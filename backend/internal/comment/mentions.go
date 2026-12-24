package comment

import (
	"regexp"
	"strings"

	"github.com/s4na/kifu/internal/directory"
)

// Only explicit directory tokens are mentions. Nicknames and email addresses
// can change or be shared by more than one person.
var mention = regexp.MustCompile(`@\{(user|team|group):([a-zA-Z0-9_.:-]{1,128})\}`)

//declscope:shared // Comment operations use the same mention parser.
func mentionedUsers(body string, d directory.Directory) map[string]bool {
	if len(d.Users) == 0 || !strings.Contains(body, "@{") {
		return nil
	}
	tokens := map[string]bool{}
	for _, m := range mention.FindAllStringSubmatch(body, -1) {
		tokens[m[1]+":"+m[2]] = true
	}
	recipients := map[string]bool{}
	for prefix, groups := range map[string][]directory.Group{"group:": d.Groups, "team:": d.Teams} {
		for _, g := range groups {
			if tokens[prefix+g.ID] {
				for _, id := range g.Members {
					tokens["user:"+id] = true
				}
			}
		}
	}
	for _, u := range d.Users {
		if tokens["user:"+u.ID] {
			recipients[u.ID] = true
		}
	}
	return recipients
}
