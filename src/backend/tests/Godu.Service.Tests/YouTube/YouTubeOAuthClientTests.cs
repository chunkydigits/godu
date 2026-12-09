using System.Net;
using FluentAssertions;
using Godu.Model.Configuration;
using Godu.Service.YouTube;
using Microsoft.Extensions.Options;

namespace Godu.Service.Tests.YouTube;

public sealed class YouTubeOAuthClientTests
{
    [Fact]
    public async Task ListMyChannelsAsync_WhenMineReturnsAChannel_ThenReadsHandleAndId()
    {
        var client = CreateClient("""
            {
              "items": [
                {
                  "id": "UCbaker",
                  "snippet": {
                    "title": "Baker",
                    "customUrl": "@Baker",
                    "description": "Loaves",
                    "thumbnails": { "default": { "url": "https://example.com/yt.png" } }
                  }
                }
              ]
            }
            """);

        var channels = await client.ListMyChannelsAsync("token");

        channels.Should().ContainSingle();
        channels[0].ChannelId.Should().Be("UCbaker");
        channels[0].Handle.Should().Be("baker");
        channels[0].Title.Should().Be("Baker");
        channels[0].ThumbnailUrl.Should().Be("https://example.com/yt.png");
    }

    [Fact]
    public async Task UserOwnsVideoAsync_WhenChannelMatches_ThenReturnsTrue()
    {
        var client = CreateClient("""
            { "items": [ { "snippet": { "channelId": "UCbaker" } } ] }
            """);

        var owned = await client.UserOwnsVideoAsync("token", "abcdefghijk", "UCbaker");

        owned.Should().BeTrue();
    }

    [Fact]
    public async Task UserOwnsVideoAsync_WhenChannelDiffers_ThenReturnsFalse()
    {
        var client = CreateClient("""
            { "items": [ { "snippet": { "channelId": "UCother" } } ] }
            """);

        var owned = await client.UserOwnsVideoAsync("token", "abcdefghijk", "UCbaker");

        owned.Should().BeFalse();
    }

    private static YouTubeOAuthClient CreateClient(string body)
    {
        var handler = new StubHandler(body);
        var http = new HttpClient(handler);
        return new YouTubeOAuthClient(http, Options.Create(new YouTubeOptions
        {
            ClientId = "client",
            ClientSecret = "secret",
        }));
    }

    private sealed class StubHandler(string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            var response = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body),
            };
            return Task.FromResult(response);
        }
    }
}
