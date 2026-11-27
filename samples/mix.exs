defmodule AcmeWeb.MixProject do
  use Mix.Project

  def project do
    [
      app: :acme_web,
      version: "1.4.2",
      elixir: "~> 1.16",
      elixirc_paths: elixirc_paths(Mix.env()),
      start_permanent: Mix.env() == :prod,
      aliases: aliases(),
      deps: deps()
    ]
  end

  def application do
    [
      mod: {AcmeWeb.Application, []},
      extra_applications: [:logger, :runtime_tools, :os_mon]
    ]
  end

  defp deps do
    [
      {:phoenix, "~> 1.7.14"},
      {:phoenix_ecto, "~> 4.6"},
      {:ecto_sql, "~> 3.12"},
      {:postgrex, ">= 0.18.0"},
      {:phoenix_live_view, "~> 0.20.17"},
      {:bandit, "~> 1.5"},
      {:jason, "~> 1.4", override: true},
      {:credo, "~> 1.7", only: [:dev, :test], runtime: false},
      {:internal_auth, git: "http://git.internal.local/acme/auth.git", branch: "main"}
    ]
  end

  defp aliases do
    [
      setup: ["deps.get", "ecto.setup"],
      "ecto.setup": ["ecto.create", "ecto.migrate", "run priv/repo/seeds.exs"],
      "ecto.reset": ["ecto.drop", "ecto.setup"],
      test: ["ecto.create --quiet", "ecto.migrate --quiet", "test"]
    ]
  end
end
