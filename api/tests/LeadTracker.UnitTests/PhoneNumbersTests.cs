using FluentAssertions;
using LeadTracker.Core;
using Xunit;

namespace LeadTracker.UnitTests;

public class PhoneNumbersTests
{
    [Theory]
    [InlineData("514 555-1234", "+15145551234")]
    [InlineData("(514) 555.1234", "+15145551234")]
    [InlineData("1-514-555-1234", "+15145551234")]
    [InlineData("+1 514 555 1234", "+15145551234")]
    [InlineData("+15145551234", "+15145551234")]
    [InlineData("+44 (0)20 7946 0958", "+442079460958")]
    [InlineData("0033 6 12 34 56 78", "+33612345678")]
    public void Number_IsStoredTheSameWay_HoweverItIsWritten(string written, string stored) =>
        PhoneNumbers.Normalize(written).Should().Be(stored);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("555-1234")]
    [InlineData("514 555-1234 poste 12")]
    [InlineData("à venir")]
    [InlineData("+1 23")]
    public void TextThatIsNotAWholeNumber_IsLeftAsItIs(string? written) =>
        PhoneNumbers.Normalize(written).Should().Be(written);
}
