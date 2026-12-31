namespace Godu.Model.Configuration;

public sealed class BlobStorageOptions
{
    public const string SectionName = "BlobStorage";

    /// <summary>
    /// Loaded from Key Vault as BlobStorage:ConnectionString
    /// (secret name BlobStorage--ConnectionString). Locally this is Azurite.
    /// </summary>
    public string ConnectionString { get; set; } = string.Empty;

    public string ContainerName { get; set; } = "images";

    public bool HasConnectionString => !string.IsNullOrWhiteSpace(ConnectionString);
}
