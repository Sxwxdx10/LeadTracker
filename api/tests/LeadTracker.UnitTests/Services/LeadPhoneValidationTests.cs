using System.ComponentModel.DataAnnotations;
using LeadTracker.Core.DTOs;
using Xunit;

namespace LeadTracker.UnitTests.Services;

public class LeadPhoneValidationTests
{
    [Theory]
    [InlineData("+15145551234")]
    [InlineData("+33612345678")]
    public void CreateLead_AcceptsInternationalNumbers(string phone)
    {
        var dto = ValidLead(phone);
        Assert.Empty(Validate(dto));
    }

    [Fact]
    public void LocalNumber_IsAccepted_AndStoredWithItsCountry()
    {
        var dto = ValidLead("514 555-1234");
        Assert.Empty(Validate(dto));
        Assert.Equal("+15145551234", dto.PhoneNumber);
    }

    [Theory]
    [InlineData("5551234")]
    [InlineData("+1")]
    [InlineData("not-a-phone")]
    public void CreateLead_RejectsNumbersOutsideE164(string phone)
    {
        var dto = ValidLead(phone);
        Assert.Contains(Validate(dto), result => result.MemberNames.Contains(nameof(CreateLeadDto.PhoneNumber)));
    }

    private static CreateLeadDto ValidLead(string phone) => new()
    {
        Title = "Projet",
        PhoneNumber = phone,
        StageId = Guid.NewGuid()
    };

    private static List<ValidationResult> Validate(CreateLeadDto dto)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(dto, new ValidationContext(dto), results, validateAllProperties: true);
        return results;
    }
}
