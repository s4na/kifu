package mcp

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"fmt"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/jsonrpc"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"go.yaml.in/yaml/v3"
)

//go:embed skills/kifu/SKILL.md
var skillText string

const skillURI = "skill://kifu/SKILL.md"

//declscope:shared // MCP setup needs the skills extension identifier.
const skillsExtension = "io.modelcontextprotocol/skills"

type skillParams struct {
	mcp.ParamsBase
	URI    string `json:"uri,omitempty"`
	Cursor string `json:"cursor,omitempty"`
}

type skillEntry struct {
	URI         string            `json:"uri"`
	Frontmatter map[string]string `json:"frontmatter"`
	Resources   []skillFile       `json:"resources"`
}

type skillFile struct {
	URI    string `json:"uri"`
	Digest string `json:"digest"`
	Size   int    `json:"size"`
}

type skillResult struct {
	mcp.ResultBase
	ResultType string       `json:"resultType"`
	TTL        int          `json:"ttlMs"`
	Scope      string       `json:"cacheScope"`
	Skills     []skillEntry `json:"skills,omitempty"`
	Skill      *skillEntry  `json:"skill,omitempty"`
}

//declscope:shared // The MCP server registers skills alongside task tools.
func registerSkills(server *mcp.Server) error {
	header, _, ok := strings.Cut(strings.TrimPrefix(skillText, "---\n"), "\n---\n")
	var meta map[string]string
	if !ok || yaml.Unmarshal([]byte(header), &meta) != nil || meta["name"] != "kifu" || meta["description"] == "" {
		return fmt.Errorf("invalid embedded kifu skill frontmatter")
	}
	file := skillFile{URI: skillURI, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256([]byte(skillText))), Size: len(skillText)}
	entry := skillEntry{URI: skillURI, Frontmatter: meta, Resources: []skillFile{file}}
	server.AddResource(&mcp.Resource{URI: skillURI, Name: meta["name"], Description: meta["description"], MIMEType: "text/markdown"},
		func(context.Context, *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
			return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: skillURI, MIMEType: "text/markdown", Text: skillText}}}, nil
		})
	if err := mcp.AddReceivingCustomMethod(server, "skills/list", func(_ context.Context, _ *mcp.ServerSession, p *skillParams) (*skillResult, error) {
		if p != nil && p.Cursor != "" {
			return nil, &jsonrpc.Error{Code: -32602, Message: "Invalid cursor"}
		}
		return &skillResult{ResultType: "complete", Scope: "public", Skills: []skillEntry{entry}}, nil
	}); err != nil {
		return err
	}
	return mcp.AddReceivingCustomMethod(server, "skills/get", func(_ context.Context, _ *mcp.ServerSession, p *skillParams) (*skillResult, error) {
		if p == nil || p.URI != skillURI {
			return nil, &jsonrpc.Error{Code: -32602, Message: "Unknown skill URI"}
		}
		return &skillResult{ResultType: "complete", Scope: "public", Skill: &entry}, nil
	})
}
