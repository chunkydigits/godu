namespace Godu.Model.Responses;

public sealed class StepDefinitionResponse
{
    public required string Id { get; init; }

    public required int Order { get; init; }

    /// <summary>"step", "gap", or "card".</summary>
    public required string Kind { get; init; }

    /// <summary>Empty on gap entries.</summary>
    public required string Title { get; init; }

    public string? Description { get; init; }

    public required double StartSeconds { get; init; }

    public required double EndSeconds { get; init; }

    public int? DurationSeconds { get; init; }

    public bool AutoAdvance { get; init; }

    public bool LoopVideo { get; init; }

    /// <summary>Gap or card copy shown while the entry counts down.</summary>
    public string? Message { get; init; }

    /// <summary>Card colour override. Null means the Godu card colours apply.</summary>
    public string? BackgroundColor { get; init; }

    /// <summary>Card text colour override. Null means the Godu card colours apply.</summary>
    public string? TextColor { get; init; }

    public double? StillSeconds { get; init; }

    public string? ImageId { get; init; }

    /// <summary>API path for the card image, when <see cref="ImageId"/> is set.</summary>
    public string? ImageUrl { get; init; }
}
