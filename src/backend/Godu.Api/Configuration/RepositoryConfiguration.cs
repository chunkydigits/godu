using Godu.Model.Configuration;
using Godu.Repository.Analytics;
using Godu.Repository.Cosmos;
using Godu.Repository.Creators;
using Godu.Repository.ExternalIdentities;
using Godu.Repository.Images;
using Godu.Repository.LinkedPlatformAccounts;
using Godu.Repository.PlayHistory;
using Godu.Repository.SavedGodus;
using Godu.Repository.StepsItems;
using Godu.Repository.Users;

namespace Godu.Api.Configuration;

public static class RepositoryConfiguration
{
    public static IServiceCollection AddGoduRepositories(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.Configure<CosmosOptions>(configuration.GetSection(CosmosOptions.SectionName));
        services.Configure<BlobStorageOptions>(configuration.GetSection(BlobStorageOptions.SectionName));

        var blobs = configuration.GetSection(BlobStorageOptions.SectionName).Get<BlobStorageOptions>()
            ?? new BlobStorageOptions();
        if (blobs.HasConnectionString)
        {
            services.AddSingleton<IImageBlobRepository, AzureImageBlobRepository>();
        }
        else
        {
            services.AddSingleton<IImageBlobRepository, DisabledImageBlobRepository>();
        }

        var cosmos = configuration.GetSection(CosmosOptions.SectionName).Get<CosmosOptions>()
            ?? new CosmosOptions { UseInMemory = true };

        if (cosmos.UseInMemory)
        {
            services.AddSingleton<IExternalIdentityRepository, InMemoryExternalIdentityRepository>();
            services.AddSingleton<ILinkedPlatformAccountRepository, InMemoryLinkedPlatformAccountRepository>();
            services.AddSingleton<IStepsItemRepository, InMemoryStepsItemRepository>();
            services.AddSingleton<ICreatorRepository, InMemoryCreatorRepository>();
            services.AddSingleton<IUserRepository, InMemoryUserRepository>();
            services.AddSingleton<IAnalyticsEventRepository, InMemoryAnalyticsEventRepository>();
            services.AddSingleton<IPlayHistoryRepository, InMemoryPlayHistoryRepository>();
            services.AddSingleton<ISavedGoduRepository, InMemorySavedGoduRepository>();
            return services;
        }

        services.AddSingleton<CosmosClientProvider>();
        services.AddSingleton<IExternalIdentityRepository, CosmosExternalIdentityRepository>();
        services.AddSingleton<ILinkedPlatformAccountRepository, CosmosLinkedPlatformAccountRepository>();
        services.AddSingleton<IStepsItemRepository, CosmosStepsItemRepository>();
        services.AddSingleton<ICreatorRepository, CosmosCreatorRepository>();
        services.AddSingleton<IUserRepository, CosmosUserRepository>();
        services.AddSingleton<IAnalyticsEventRepository, CosmosAnalyticsEventRepository>();
        services.AddSingleton<IPlayHistoryRepository, CosmosPlayHistoryRepository>();
        services.AddSingleton<ISavedGoduRepository, CosmosSavedGoduRepository>();
        return services;
    }
}
