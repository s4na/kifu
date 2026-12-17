# Read only local configuration. Never accept executable paths from Docker.
require "date"
require "yaml"
require "json"

begin
  config = YAML.safe_load(File.read(File.expand_path("~/kifu.yaml")),
                          permitted_classes: [Date, Time], aliases: true)
  mode = config[ARGV.fetch(0)] if config.is_a?(Hash)
  hooks = mode["hooks"] if mode.is_a?(Hash)
  puts JSON.generate(hooks)
rescue Psych::Exception, JSON::GeneratorError, SystemCallError
  abort "kifu.yaml の hooks を読み込めません。設定を確認してください。"
end
