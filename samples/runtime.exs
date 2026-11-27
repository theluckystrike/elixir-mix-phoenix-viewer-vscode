import Config

if config_env() == :prod do
  database_url = System.fetch_env!("DATABASE_URL")

  config :acme_web, AcmeWeb.Repo,
    url: database_url,
    pool_size: String.to_integer(System.get_env("POOL_SIZE") || "10"),
    ssl: true

  config :acme_web, AcmeWeb.Endpoint,
    url: [host: System.get_env("PHX_HOST") || "example.com", port: 443, scheme: "https"],
    http: [ip: {0, 0, 0, 0}, port: 4000],
    secret_key_base: System.fetch_env!("SECRET_KEY_BASE"),
    check_origin: ["https://example.com"]
end
