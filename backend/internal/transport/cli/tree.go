package cli

import (
	"flag"
	"fmt"
	"strings"
	"unicode"

	"github.com/s4na/kifu/internal/item"
)

// Text is printed verbatim instead of being encoded as JSON.
type Text string

//declscope:shared // The CLI dispatcher delegates tree rendering to a separate file.
func tree(s item.Service, kind string, args []string) (Text, error) {
	name := "kifu tree"
	if kind != "" {
		name = "kifu " + kind + " tree"
	}
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	all := fs.Bool("all", false, "アーカイブ済みの項目も表示")
	fs.Usage = func() {
		usage := name
		if kind != "" {
			usage += " [ID]"
		}
		_, _ = fmt.Fprintln(fs.Output(), usage+" [--all]  配下の項目と TODO をツリー表示")
		fs.PrintDefaults()
	}
	var id int64
	if kind != "" && len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		var err error
		id, err = targetID(args)
		if err != nil {
			return "", err
		}
		args = args[1:]
	}
	if err := parse(fs, args); err != nil {
		return "", err
	}
	rows, err := s.TreeRows(kind, id)
	if err != nil {
		return "", err
	}
	return formatTree(rows, kind, id, *all), nil
}

func treeLabel(title string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == '\u2028' || r == '\u2029' {
			return ' '
		}
		return r
	}, title)
}

func formatTree(rows []item.TreeRow, kind string, id int64, all bool) Text {
	kinds := map[string]string{"initiative": "目標", "project": "プロジェクト", "issue": "イシュー"}
	statuses := map[string]string{"backlog": "いつかやる", "todo": "やる", "in_progress": "作業中", "waiting": "待ち", "done": "完了"}
	byID := make(map[int64]*item.TreeRow, len(rows))
	for i := range rows {
		byID[rows[i].ID] = &rows[i]
	}
	visible := make(map[int64]bool, len(rows))
	for i := range rows {
		row := &rows[i]
		if row.Archived && !all && row.ID != id {
			continue
		}
		for row != nil && !visible[row.ID] {
			visible[row.ID] = true
			row = byID[row.Parent]
		}
	}
	children := map[int64][]*item.TreeRow{}
	var roots []*item.TreeRow
	for i := range rows {
		row := &rows[i]
		if !visible[row.ID] {
			continue
		}
		if row.ID == id || byID[row.Parent] == nil {
			if kind == "" || row.Kind == kind {
				roots = append(roots, row)
			}
		} else {
			children[row.Parent] = append(children[row.Parent], row)
		}
	}
	var out strings.Builder
	var write func(*item.TreeRow, string)
	write = func(row *item.TreeRow, prefix string) {
		fmt.Fprintf(&out, "%s #%d %s", kinds[row.Kind], row.ID, treeLabel(row.Title))
		if label := statuses[row.Status]; label != "" {
			fmt.Fprintf(&out, " [%s]", label)
		}
		if row.Archived {
			out.WriteString(" [アーカイブ]")
		}
		out.WriteByte('\n')
		kids := children[row.ID]
		branch := func(last bool) string {
			if last {
				out.WriteString(prefix + "└── ")
				return prefix + "    "
			}
			out.WriteString(prefix + "├── ")
			return prefix + "│   "
		}
		for n, todo := range row.Todos {
			branch(n == len(row.Todos)-1 && len(kids) == 0)
			mark := " "
			if todo.Done {
				mark = "x"
			}
			fmt.Fprintf(&out, "[%s] %s\n", mark, treeLabel(todo.Title))
		}
		for n, child := range kids {
			write(child, branch(n == len(kids)-1))
		}
	}
	for _, root := range roots {
		write(root, "")
	}
	return Text(out.String())
}
