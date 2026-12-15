class Kifu < Formula
  desc "Local task manager with a browser UI and MCP server"
  homepage "https://github.com/s4na/kifu"
  url "https://github.com/s4na/kifu.git",
      revision: "84a25e17f40d7d07c1522bc713971560b839ecd2"
  version "0.2.0"
  head "https://github.com/s4na/kifu.git", branch: "main"

  def install
    libexec.install "VERSION", "bin", "src", "Dockerfile", ".dockerignore", "go.mod", "go.sum",
                     "index.html", "vite.config.js", "package.json", "package-lock.json"
    libexec.install Dir["*.go"]
    (bin/"kifu").write <<~SH
      #!/bin/bash
      export KIFU_ENV="${KIFU_ENV:-production}"
      exec "#{libexec}/bin/kifu" "$@"
    SH
  end

  def caveats
    "Start Docker Desktop before running kifu. The first launch builds the image."
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/kifu --version").strip
    assert_match "Expected production", shell_output("#{bin}/kifu --mode invalid 2>&1", 2)
  end
end
