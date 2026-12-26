using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using LeadTracker.Core.DTOs;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Service implementation for comment management
/// </summary>
public class CommentService : ICommentService
{
    private readonly LeadTrackerDbContext _context;
    private readonly ITenantContext _tenantContext;
    private readonly ILogger<CommentService> _logger;
    private readonly RecordRemover _remover;

    public CommentService(
        LeadTrackerDbContext context,
        ITenantContext tenantContext,
        ILogger<CommentService> logger,
        RecordRemover remover)
    {
        _remover = remover;
        _context = context;
        _tenantContext = tenantContext;
        _logger = logger;
    }

    public async Task<CommentListResponseDto> GetCommentsAsync(CommentQueryDto query)
    {
        _logger.LogInformation("GetCommentsAsync called with query parameters");

        var commentsQuery = _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId)
            .Include(c => c.User)
            .AsQueryable();

        // Apply filters
        if (query.LeadId.HasValue)
        {
            commentsQuery = commentsQuery.Where(c => c.LeadId == query.LeadId.Value);
        }

        if (query.TaskId.HasValue)
        {
            commentsQuery = commentsQuery.Where(c => c.TaskId == query.TaskId.Value);
        }

        if (query.ActivityId.HasValue)
        {
            commentsQuery = commentsQuery.Where(c => c.ActivityId == query.ActivityId.Value);
        }

        if (query.UserId.HasValue)
        {
            commentsQuery = commentsQuery.Where(c => c.UserId == query.UserId.Value);
        }

        // Only get top-level comments (not replies)
        commentsQuery = commentsQuery.Where(c => c.ParentCommentId == null);

        // Apply sorting
        commentsQuery = query.SortBy?.ToLower() switch
        {
            "content" => query.SortDirection == "asc" ? commentsQuery.OrderBy(c => c.Content) : commentsQuery.OrderByDescending(c => c.Content),
            _ => query.SortDirection == "asc" ? commentsQuery.OrderBy(c => c.CreatedAt) : commentsQuery.OrderByDescending(c => c.CreatedAt)
        };

        // Get total count
        var totalCount = await commentsQuery.CountAsync();

        // Apply pagination
        var comments = await commentsQuery
            .Skip((query.PageNumber - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync();

        // Map to DTOs
        var commentDtos = await WithRepliesAsync(comments);

        var totalPages = (int)Math.Ceiling((double)totalCount / query.PageSize);

        return new CommentListResponseDto
        {
            Data = commentDtos,
            TotalCount = totalCount,
            Page = query.PageNumber,
            PageSize = query.PageSize,
            TotalPages = totalPages,
            HasPreviousPage = query.PageNumber > 1,
            HasNextPage = query.PageNumber < totalPages
        };
    }

    public async Task<CommentResponseDto?> GetCommentByIdAsync(Guid id)
    {
        var comment = await _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId)
            .Include(c => c.User)
            .FirstOrDefaultAsync(c => c.Id == id);

        if (comment == null)
        {
            return null;
        }

        return (await WithRepliesAsync(new[] { comment })).Single();
    }

    public async Task<CommentResponseDto> CreateCommentAsync(CreateCommentDto createDto)
    {
        if (!_tenantContext.OrganizationId.HasValue)
        {
            throw new InvalidOperationException("Organization context is not available");
        }

        if (!_tenantContext.UserId.HasValue)
        {
            throw new InvalidOperationException("User context is not available");
        }

        await _context.EnsureInCurrentTenantAsync<Lead>(createDto.LeadId);
        await _context.EnsureInCurrentTenantAsync<Core.Entities.Task>(createDto.TaskId);
        await _context.EnsureInCurrentTenantAsync<Activity>(createDto.ActivityId);
        await _context.EnsureInCurrentTenantAsync<Comment>(createDto.ParentCommentId);

        // A reply belongs to the same lead, task and activity as the comment it answers.
        var parent = createDto.ParentCommentId.HasValue
            ? await _context.Comments.SingleAsync(c => c.Id == createDto.ParentCommentId)
            : null;

        var comment = new Comment
        {
            Id = Guid.NewGuid(),
            Content = createDto.Content,
            LeadId = parent == null ? createDto.LeadId : parent.LeadId,
            TaskId = parent == null ? createDto.TaskId : parent.TaskId,
            ActivityId = parent == null ? createDto.ActivityId : parent.ActivityId,
            ParentCommentId = createDto.ParentCommentId,
            UserId = _tenantContext.UserId.Value,
            OrganizationId = _tenantContext.OrganizationId.Value,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _context.Comments.Add(comment);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Comment {CommentId} created successfully", comment.Id);

        return await GetCommentByIdAsync(comment.Id) ?? throw new InvalidOperationException("Failed to retrieve created comment");
    }

    public async Task<CommentResponseDto?> UpdateCommentAsync(Guid id, UpdateCommentDto updateDto)
    {
        var comment = await _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId)
            .FirstOrDefaultAsync(c => c.Id == id);

        if (comment == null)
        {
            return null;
        }

        // Check if user owns the comment
        if (comment.UserId != _tenantContext.UserId)
        {
            throw new UnauthorizedAccessException("You can only edit your own comments");
        }

        comment.Content = updateDto.Content;
        comment.EditedAt = DateTime.UtcNow;
        comment.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        _logger.LogInformation("Comment {CommentId} updated successfully", id);

        return await GetCommentByIdAsync(id);
    }

    public async Task<bool> DeleteCommentAsync(Guid id)
    {
        var comment = await _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId)
            .FirstOrDefaultAsync(c => c.Id == id);

        if (comment == null)
        {
            return false;
        }

        // Check if user owns the comment
        if (comment.UserId != _tenantContext.UserId)
        {
            throw new UnauthorizedAccessException("You can only delete your own comments");
        }

        if (await _context.Comments.AnyAsync(c => c.ParentCommentId == id))
        {
            throw new InvalidOperationException("A comment that has replies cannot be deleted");
        }

        await _remover.RemoveAsync(comment);

        _logger.LogInformation("Comment {CommentId} deleted successfully", id);

        return true;
    }

    public async Task<List<CommentResponseDto>> GetCommentsByLeadIdAsync(Guid leadId)
    {
        var comments = await _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId && c.LeadId == leadId && c.ParentCommentId == null)
            .Include(c => c.User)
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync();

        return await WithRepliesAsync(comments);
    }

    public async Task<List<CommentResponseDto>> GetCommentsByTaskIdAsync(Guid taskId)
    {
        var comments = await _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId && c.TaskId == taskId && c.ParentCommentId == null)
            .Include(c => c.User)
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync();

        return await WithRepliesAsync(comments);
    }

    public async Task<List<CommentResponseDto>> GetCommentsByActivityIdAsync(Guid activityId)
    {
        var comments = await _context.Comments
            .Where(c => c.OrganizationId == _tenantContext.OrganizationId && c.ActivityId == activityId && c.ParentCommentId == null)
            .Include(c => c.User)
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync();

        return await WithRepliesAsync(comments);
    }

    /// <summary>
    /// The comments with their replies below them, and the replies to those, oldest first.
    /// </summary>
    private async Task<List<CommentResponseDto>> WithRepliesAsync(IEnumerable<Comment> comments)
    {
        var result = comments.Select(MapToResponseDto).ToList();
        for (var level = result; level.Count > 0;)
        {
            var parents = level.ToDictionary(comment => comment.Id);
            var replies = await _context.Comments
                .Where(c => c.OrganizationId == _tenantContext.OrganizationId && c.ParentCommentId != null && parents.Keys.Contains(c.ParentCommentId.Value))
                .Include(c => c.User)
                .OrderBy(c => c.CreatedAt)
                .ToListAsync();

            level = replies.Select(MapToResponseDto).ToList();
            foreach (var reply in level)
            {
                parents[reply.ParentCommentId!.Value].Replies.Add(reply);
            }
        }

        return result;
    }

    private static CommentResponseDto MapToResponseDto(Comment comment)
    {
        return new CommentResponseDto
        {
            Id = comment.Id,
            Content = comment.Content,
            EditedAt = comment.EditedAt,
            LeadId = comment.LeadId,
            TaskId = comment.TaskId,
            ActivityId = comment.ActivityId,
            ParentCommentId = comment.ParentCommentId,
            UserId = comment.UserId,
            CreatedAt = comment.CreatedAt,
            UpdatedAt = comment.UpdatedAt,
            UserName = comment.User?.FullName,
            IsEdited = comment.IsEdited,
            IsReply = comment.IsReply
        };
    }
}
