"""Example: Basic usage of Apollo configuration."""

from apollo.config.settings import ApolloConfig

# Load configuration from environment
config = ApolloConfig.load()

# Or create configuration programmatically
config = ApolloConfig()
config.sophia.host = "localhost"
config.sophia.port = 8080

print(f"Sophia URL: http://{config.sophia.host}:{config.sophia.port}")
