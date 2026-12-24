package item

import "slices"

// Successor starts a fresh occurrence without changing the completed issue.
func (i Item) Successor(due string) Item {
	i.Assignments = slices.Clone(i.Assignments)
	i.Todos = slices.Clone(i.Todos)
	for n := range i.Assignments {
		i.Assignments[n].ActualHours = 0
	}
	for n := range i.Todos {
		i.Todos[n].Done = false
	}
	return Item{
		Kind: "issue", Status: "todo", Title: i.Title, Parent: i.Parent, CreatedAt: i.CompletedAt,
		Recurrence: i.Recurrence, Due: due,
		Assignments: i.Assignments, Body: i.Body, Tags: i.Tags, RelatedURLs: i.RelatedURLs, Todos: i.Todos,
	}
}

// StartsNextOccurrence is shared by the board and the full editor.
func StartsNextOccurrence(previous, next, recurrence string) bool {
	return previous != "done" && next == "done" && recurrence != ""
}

func (i Item) NeedsRecurrenceCheck(previousDue, previousRule string) bool {
	return i.Recurrence != "" && (previousDue != i.Due || previousRule != i.Recurrence)
}
