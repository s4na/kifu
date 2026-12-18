class Kifu < Formula
  desc "Local task manager with a browser UI and MCP server"
  homepage "https://github.com/s4na/kifu"
  url "https://github.com/s4na/kifu.git",
      revision: "cb0a5e37989d1967b784626a63c2951e4035c40e"
  version "1.46.0"
  license "MIT"
  head "https://github.com/s4na/kifu.git", branch: "main"

  def install
    libexec.install "VERSION", "LICENSE", "bin", "Dockerfile", ".dockerignore"
    if File.directory?("front")
      libexec.install "front", "backend"
    else
      libexec.install "src", "go.mod", "go.sum", "index.html", "vite.config.js", "package.json", "package-lock.json"
      libexec.install Dir["*.go"]
    end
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
