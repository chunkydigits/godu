using Godu.Model.Responses;
using Godu.Service.YouTube;
using FluentAssertions;

namespace Godu.Service.Tests.YouTube;

public sealed class YouTubeVideoRefTests
{
    [Theory]
    [InlineData("dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://youtu.be/dQw4w9WgXcQ?t=30", "dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/live/dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=12s", "dQw4w9WgXcQ")]
    [InlineData("https://music.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ")]
    [InlineData("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLxxxx", "dQw4w9WgXcQ")]
    [InlineData("https://youtu.be/12345678901", "12345678901")]
    public void TryParse_WhenYouTubeVideo_ThenReturnsId(string input, string expected)
    {
        var ok = YouTubeVideoRef.TryParse(input, out var videoId);

        ok.Should().BeTrue();
        videoId.Should().Be(expected);
        YouTubeVideoRef.CanonicalWatchUrl(videoId).Should().Be($"https://www.youtube.com/watch?v={expected}");
    }

    [Theory]
    [InlineData("")]
    [InlineData("12345678901")]
    [InlineData("nope")]
    [InlineData("not-a-video-id")]
    [InlineData("https://www.youtube.com/playlist?list=PLxxxx")]
    [InlineData("https://www.youtube.com/@jawed")]
    [InlineData("https://example.com/watch?v=dQw4w9WgXcQ")]
    [InlineData("https://www.tiktok.com/@user/video/12345678901")]
    public void TryParse_WhenNotAVideo_ThenRejects(string input)
    {
        YouTubeVideoRef.TryParse(input, out _).Should().BeFalse();
    }

    [Theory]
    [InlineData("https://www.youtube.com/@Jawed", "jawed")]
    [InlineData("http://www.youtube.com/@jawed", "jawed")]
    [InlineData("https://www.youtube.com/channel/UC4QobU6STFB0P71PMvOGN5A", null)]
    public void HandleFromProfileUrl_WhenUrlProvided_ThenReadsHandle(string url, string? expected)
    {
        YouTubeVideoRef.HandleFromProfileUrl(url).Should().Be(expected);
    }
}

public sealed class YouTubeChapterParserTests
{
    [Fact]
    public void ParseDescription_WhenTimestampLines_ThenReturnsChapters()
    {
        const string description = """
            Some intro text
            https://www.youtube.com/watch?v=abc

            00:00 Intro
            00:05 The cool thing
            00:17 End
            """;

        var chapters = YouTubeChapterParser.ParseDescription(description);

        chapters.Should().BeEquivalentTo(
            [
                new YouTubeChapterResponse { Title = "Intro", StartSeconds = 0 },
                new YouTubeChapterResponse { Title = "The cool thing", StartSeconds = 5 },
                new YouTubeChapterResponse { Title = "End", StartSeconds = 17 },
            ],
            options => options.WithStrictOrdering());
    }

    [Fact]
    public void ParseDescription_WhenHourAndDash_ThenParsesBoth()
    {
        const string description = """
            0:00 - Opening
            1:02:03 Later on
            """;

        var chapters = YouTubeChapterParser.ParseDescription(description);

        chapters.Should().HaveCount(2);
        chapters[0].StartSeconds.Should().Be(0);
        chapters[1].Title.Should().Be("Later on");
        chapters[1].StartSeconds.Should().Be(3723);
    }

    [Fact]
    public void ParseDescription_WhenChaptersFollowTheProse_ThenReturnsThoseSteps()
    {
        const string description = """
            A beginner loaf, with the written recipe linked below.
            https://example.com/recipe

            Video Chapters
            00:00 Beginner Sourdough Bread
            00:15 Feeding Your Starter
            01:18 Mixing the Dough
            """;

        var chapters = YouTubeChapterParser.ParseDescription(description);

        chapters.Select(chapter => chapter.Title).Should().Equal(
            "Beginner Sourdough Bread",
            "Feeding Your Starter",
            "Mixing the Dough");
        chapters[2].StartSeconds.Should().Be(78);
    }

    [Fact]
    public void ParseDescription_WhenFewerThanTwoTimestamps_ThenReturnsEmpty()
    {
        YouTubeChapterParser.ParseDescription("00:00 Only one").Should().BeEmpty();
        YouTubeChapterParser.ParseDescription("no timestamps here").Should().BeEmpty();
    }

    [Fact]
    public void ParseDescription_WhenTimeGoesBackwards_ThenSkipsThatLine()
    {
        const string description = """
            00:00 Start
            00:20 Middle
            00:10 Not a chapter
            00:40 End
            """;

        var chapters = YouTubeChapterParser.ParseDescription(description);

        chapters.Select(chapter => chapter.Title).Should().Equal("Start", "Middle", "End");
    }
}
