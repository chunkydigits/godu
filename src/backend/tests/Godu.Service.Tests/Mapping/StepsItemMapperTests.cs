using FluentAssertions;
using Godu.Model.Documents;
using Godu.Model.Requests;
using Godu.Service.Mapping;

namespace Godu.Service.Tests.Mapping;

public sealed class StepsItemMapperTests
{
    [Fact]
    public void ToStepDocuments_WhenCard_ThenKeepsColourAndStill()
    {
        var steps = StepsItemMapper.ToStepDocuments(
        [
            new StepDefinitionRequest
            {
                Order = 1,
                Kind = "card",
                DurationSeconds = 40,
                AutoAdvance = true,
                Message = "  Rest  ",
                BackgroundColor = "#02c998",
                TextColor = "#002116",
                StillSeconds = 8,
            },
        ]);

        var card = steps.Should().ContainSingle().Subject;
        card.Kind.Should().Be("card");
        card.DurationSeconds.Should().Be(40);
        card.AutoAdvance.Should().BeTrue();
        card.Message.Should().Be("Rest");
        card.Title.Should().Be("Rest");
        card.BackgroundColor.Should().Be("#02C998");
        card.TextColor.Should().Be("#002116");
        card.StillSeconds.Should().Be(8);
        card.ImageId.Should().BeNull();
        card.StartSeconds.Should().Be(0);
        card.EndSeconds.Should().Be(0);
    }

    [Fact]
    public void ToStepDocuments_WhenCardIsUntimed_ThenKeepsHoldAndAutoAdvance()
    {
        var steps = StepsItemMapper.ToStepDocuments(
        [
            new StepDefinitionRequest
            {
                Order = 1,
                Kind = "card",
                DurationSeconds = null,
                AutoAdvance = false,
                Message = "Read this",
            },
        ]);

        var card = steps.Should().ContainSingle().Subject;
        card.DurationSeconds.Should().BeNull();
        card.AutoAdvance.Should().BeFalse();
    }

    [Fact]
    public void ToStepDocuments_WhenCardHasImage_ThenKeepsImageId()
    {
        var steps = StepsItemMapper.ToStepDocuments(
        [
            new StepDefinitionRequest
            {
                Order = 1,
                Kind = "card",
                DurationSeconds = 20,
                ImageId = "img_01TESTIMAGEID000000000000",
            },
        ]);

        var card = steps.Should().ContainSingle().Subject;
        card.ImageId.Should().Be("img_01TESTIMAGEID000000000000");
        card.StillSeconds.Should().BeNull();
        card.BackgroundColor.Should().BeNull();
        card.TextColor.Should().BeNull();
    }

    [Fact]
    public void ToStepDocuments_WhenCardHasTitleAndDescription_ThenKeepsCopy()
    {
        var steps = StepsItemMapper.ToStepDocuments(
        [
            new StepDefinitionRequest
            {
                Order = 1,
                Kind = "card",
                Title = "  Rest  ",
                Description = "  Breathe slowly  ",
                DurationSeconds = 20,
            },
        ]);

        var card = steps.Should().ContainSingle().Subject;
        card.Title.Should().Be("Rest");
        card.Description.Should().Be("Breathe slowly");
    }

    [Fact]
    public void ToResponse_WhenLegacyCardColoursMatch_ThenLiftsThemToTheGodu()
    {
        var response = StepsItemMapper.ToResponse(new StepsItemDocument
        {
            Id = "steps_1",
            CreatedByUserId = "usr_1",
            Visibility = "private",
            Status = "published",
            Title = "Cards",
            Video = new VideoReferenceDocument
            {
                Provider = "none",
                ExternalVideoId = string.Empty,
                SourceUrl = string.Empty,
            },
            Steps =
            [
                new StepDefinitionDocument
                {
                    Id = "card_1",
                    Order = 1,
                    Kind = "card",
                    StartSeconds = 0,
                    EndSeconds = 0,
                    Message = "Hold",
                    BackgroundColor = "#112233",
                    TextColor = "#ffffff",
                },
                new StepDefinitionDocument
                {
                    Id = "card_2",
                    Order = 2,
                    Kind = "card",
                    StartSeconds = 0,
                    EndSeconds = 0,
                    Title = "Go",
                    BackgroundColor = "#445566",
                    TextColor = "#ffffff",
                },
            ],
        });

        response.CardBackgroundColor.Should().Be("#112233");
        response.CardTextColor.Should().Be("#FFFFFF");
        response.Steps[0].Title.Should().Be("Hold");
        response.Steps[0].BackgroundColor.Should().BeNull();
        response.Steps[0].TextColor.Should().BeNull();
        response.Steps[1].BackgroundColor.Should().Be("#445566");
        response.Steps[1].TextColor.Should().BeNull();
    }

    [Fact]
    public void ToResponse_WhenCoverImageSet_ThenReturnsImageUrl()
    {
        var response = StepsItemMapper.ToResponse(new StepsItemDocument
        {
            Id = "steps_1",
            CreatedByUserId = "usr_1",
            Visibility = "private",
            Status = "published",
            Title = "Cards",
            CoverImageId = "img_01TESTIMAGEID000000000000",
            Video = new VideoReferenceDocument
            {
                Provider = "none",
                ExternalVideoId = string.Empty,
                SourceUrl = string.Empty,
            },
            Steps = [],
        });

        response.CoverImageId.Should().Be("img_01TESTIMAGEID000000000000");
        response.CoverImageUrl.Should().Be("/api/images/img_01TESTIMAGEID000000000000");
    }

    [Fact]
    public void NormaliseExternalUrl_WhenHostOnly_ThenAddsHttps()
    {
        StepsItemMapper.NormaliseExternalUrl("example.com/guide")
            .Should().Be("https://example.com/guide");
    }

    [Fact]
    public void ToVideoDocument_WhenVideoOff_ThenPersistsPlaceholder()
    {
        var video = StepsItemMapper.ToVideoDocument(
            new VideoReferenceRequest
            {
                Provider = "tiktok",
                ExternalVideoId = "123",
                SourceUrl = "https://www.tiktok.com/@x/video/123",
            },
            useVideoContent: false);

        video.Provider.Should().Be("none");
        video.ExternalVideoId.Should().BeEmpty();
        video.SourceUrl.Should().BeEmpty();
        StepsItemMapper.UsesVideoContent(new StepsItemDocument
        {
            Id = "steps_1",
            CreatedByUserId = "usr_1",
            Visibility = "private",
            Status = "published",
            Title = "Cards",
            UseVideoContent = false,
            Video = video,
            Steps = [],
        }).Should().BeFalse();
    }

    [Fact]
    public void PublicPathFor_WhenCardsOnlyWithHandle_ThenUsesTikTokUrl()
    {
        var path = StepsItemMapper.PublicPathFor(new StepsItemDocument
        {
            Id = "steps_1",
            CreatedByUserId = "usr_1",
            Visibility = "public",
            Status = "published",
            Title = "Cards",
            Slug = "hold",
            UseVideoContent = false,
            Video = new VideoReferenceDocument
            {
                Provider = "none",
                ExternalVideoId = string.Empty,
                SourceUrl = string.Empty,
                CreatorUsername = "coach",
            },
            Steps = [],
        });

        path.Should().Be("/t/coach/hold");
    }
}
