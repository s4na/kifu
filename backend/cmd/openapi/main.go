// Command openapi describes the JSON API used by the Solid client.
package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"reflect"
	"strings"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/s4na/kifu/internal/app"
	"github.com/s4na/kifu/internal/comment"
	"github.com/s4na/kifu/internal/directory"
	"github.com/s4na/kifu/internal/issue"
	"github.com/s4na/kifu/internal/item"
	"github.com/s4na/kifu/internal/notification"
	"github.com/s4na/kifu/internal/review"
	"github.com/s4na/kifu/internal/sprint"
	web "github.com/s4na/kifu/internal/transport/http"
	"github.com/s4na/kifu/internal/view"
)

type object = map[string]any
type schema = jsonschema.Schema
type schemas map[string]*schema

func main() {
	types := schemas{
		"Kind":   enum("initiative", "project", "issue", "view"),
		"Status": enum(issue.Statuses()...),
		"Mode":   enum(view.Modes()...),
	}
	paths := map[string]object{}
	for _, route := range web.JSONRoutes() {
		responses := object{
			"200": object{"description": "OK", "content": content("application/json", types.model(route.Output))},
			"403": failure(http.StatusForbidden),
		}
		if route.Method == http.MethodGet && (route.Output == reflect.TypeFor[[]review.PendingCount]() || route.Output == reflect.TypeFor[sprint.SprintSettings]()) {
			responses["500"] = failure(http.StatusInternalServerError)
		}
		op := object{"responses": responses}
		if route.Input != nil {
			body := object{"schema": types.model(route.Input)}
			if route.Input == reflect.TypeFor[item.Item]() {
				body["schema"] = ref("SaveItem")
				body["examples"] = object{
					"create": object{"summary": "新規作成", "value": item.Item{Kind: "issue", Title: "説明を追加する"}},
					"update": object{"summary": "更新", "value": item.Item{ID: 1, Version: 1, Kind: "issue", Title: "説明を修正する"}},
				}
			}
			op["requestBody"] = object{"required": true, "content": object{"application/json": body}}
			responses["400"] = failure(http.StatusBadRequest)
			responses["415"] = failure(http.StatusUnsupportedMediaType)
			if model := types[route.Input.Name()]; route.Input == reflect.TypeFor[review.AnswerReview]() ||
				route.Input == reflect.TypeFor[item.TodoExtraction]() || route.Input == reflect.TypeFor[item.Reorder]() || (model != nil && model.Properties["version"] != nil) {
				responses["409"] = failure(http.StatusConflict)
			}
		}
		if paths[route.Path] == nil {
			paths[route.Path] = object{}
		}
		paths[route.Path][strings.ToLower(route.Method)] = op
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	if err := enc.Encode(object{
		"openapi": "3.1.0", "info": object{"title": "Kifu", "version": "1"},
		"paths": paths, "components": object{"schemas": types},
	}); err != nil {
		log.Fatal(err)
	}
}

func content(media string, s *schema) object { return object{media: object{"schema": s}} }

func failure(code int) object {
	return object{"description": http.StatusText(code), "content": content("text/plain", &schema{Type: "string"})}
}

func enum(values ...string) *schema {
	s := &schema{Type: "string"}
	for _, value := range values {
		s.Enum = append(s.Enum, value)
	}
	return s
}

func ref(name string) *schema { return &schema{Ref: "#/components/schemas/" + name} }

// The store returns empty lists as [], and encoding/json omits empty optional slices.
func (types schemas) model(t reflect.Type) *schema {
	if t.Kind() == reflect.Slice {
		return &schema{Type: "array", Items: types.model(t.Elem())}
	}
	if types[t.Name()] != nil {
		return ref(t.Name())
	}
	s, err := jsonschema.ForType(t, nil)
	if err != nil {
		log.Fatal(err)
	}
	types[t.Name()] = s
	fields := s.Properties
	switch t {
	case reflect.TypeFor[app.Config]():
		fields["directory"] = types.model(reflect.TypeFor[directory.Directory]())
	case reflect.TypeFor[directory.Directory]():
		fields["users"] = types.model(reflect.TypeFor[[]directory.User]())
		fields["groups"] = types.model(reflect.TypeFor[[]directory.Group]())
		fields["teams"] = types.model(reflect.TypeFor[[]directory.Group]())
	case reflect.TypeFor[directory.Group]():
		fields["members"] = &schema{Type: "array", Items: &schema{Type: "string"}}
	case reflect.TypeFor[notification.NotificationList]():
		fields["notifications"] = types.model(reflect.TypeFor[[]notification.Notification]())
	case reflect.TypeFor[review.ReviewList]():
		fields["reviews"] = types.model(reflect.TypeFor[[]review.Review]())
	case reflect.TypeFor[review.NewReview](), reflect.TypeFor[review.Review]():
		fields["choices"] = types.model(reflect.TypeFor[[]review.Choice]())
		if t == reflect.TypeFor[review.Review]() {
			fields["messages"] = types.model(reflect.TypeFor[[]review.Message]())
		}
		fields["options"] = &schema{Type: "array", Items: &schema{Type: "string"}}
		fields["format"] = enum("text", "html", "ui")
		fields["kind"] = enum("approval", "choice", "text")
	case reflect.TypeFor[review.ReviewFilter]():
		fields["state"] = enum("pending", "answered", "all")
	case reflect.TypeFor[comment.CommentList]():
		fields["comments"] = types.model(reflect.TypeFor[[]comment.Comment]())
	case reflect.TypeFor[item.Move]():
		fields["status"] = ref("Status")
	case reflect.TypeFor[item.Overview](), reflect.TypeFor[item.Page]():
		types.model(reflect.TypeFor[item.Item]())
		summary := types["Item"].CloneSchemas()
		delete(summary.Properties, "body")
		delete(summary.Properties, "related_urls")
		types["ItemSummary"] = summary
		fields["items"] = &schema{Type: "array", Items: ref("ItemSummary")}
		if t == reflect.TypeFor[item.Page]() {
			fields["progress"] = types.model(reflect.TypeFor[[]item.IssueProgress]())
			fields["project_ids"] = &schema{Type: "array", Items: &schema{Type: "integer"}}
		}
		if t == reflect.TypeFor[item.Overview]() {
			fields["issues"] = &schema{Type: "array", Items: &schema{Type: "integer"}}
		}
	case reflect.TypeFor[item.TodoExtraction]():
		types.model(reflect.TypeFor[item.Item]())
		fields["parent"] = ref("SaveItem")
		fields["indexes"] = &schema{Type: "array", Items: &schema{Type: "integer"}}
	case reflect.TypeFor[item.ItemUpdate]():
		fields["status"], fields["mode"] = ref("Status"), ref("Mode")
		fields["tags"] = &schema{Type: "array", Items: &schema{Type: "string"}}
	case reflect.TypeFor[item.Filter]():
		fields["kind"] = ref("Kind")
	case reflect.TypeFor[item.Item]():
		fields["kind"], fields["status"], fields["mode"] = ref("Kind"), ref("Status"), ref("Mode")
		fields["assignments"] = types.model(reflect.TypeFor[[]issue.Assignment]())
		fields["todos"] = types.model(reflect.TypeFor[[]issue.Todo]())
		fields["related_urls"] = &schema{Type: "array", Items: &schema{Type: "string"}}
		fields["tags"] = &schema{Type: "array", Items: &schema{Type: "string"}}
		fields["id"].Minimum = new(1.0)
		fields["version"].Minimum = new(1.0)
		types["SaveItem"] = saveItem(s)
		s.Required = append(s.Required, "id", "version")
	}
	return ref(t.Name())
}

// A saved item always has both fields, but only updates send them back.
func saveItem(item *schema) *schema {
	create := item.CloneSchemas()
	for _, field := range []string{"project_title", "board_order", "updated_at", "created_at", "completed_at", "archived_at", "archive_reason", "effort"} {
		delete(create.Properties, field)
	}
	update := create.CloneSchemas()
	update.Required = append(update.Required, "id", "version")
	// A false schema rejects even a single identity field on creation.
	for _, field := range []string{"id", "version"} {
		create.Properties[field] = &schema{Not: &schema{}}
	}
	return &schema{OneOf: []*schema{create, update}}
}
