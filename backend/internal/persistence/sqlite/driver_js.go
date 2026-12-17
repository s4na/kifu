package sqlite

import (
	"database/sql"
	"database/sql/driver"
	"fmt"
	"io"
	"math"
	"strings"
	"syscall/js"
)

// The Pages build runs the same queries and migrations against sql.js.
// A request owns the connection until its IndexedDB transaction finishes.
type browserDriver struct{}
type connection struct {
	db        js.Value
	functions []js.Func
}
type statement struct {
	connection
	query string
}
type cursor struct {
	stmt  js.Value
	names []string
}

func init() {
	sql.Register("kifu-sqlite", browserDriver{})
}

func (browserDriver) Open(string) (driver.Conn, error) {
	db := js.Global().Get("kifuDB")
	var funcs []js.Func
	for name, fn := range map[string]func(string) string{"kifu_lower": strings.ToLower, "kifu_sort": sortKey} {
		callback := js.FuncOf(func(_ js.Value, args []js.Value) any { return fn(args[0].String()) })
		// sql.js uses Function.length to register the SQL arity.
		js.Global().Get("Object").Call("defineProperty", callback, "length", map[string]any{"value": 1})
		funcs = append(funcs, callback)
		db.Call("create_function", name, callback)
	}
	db.Call("run", "PRAGMA foreign_keys=ON")
	return connection{db, funcs}, nil
}

func (c connection) Prepare(query string) (driver.Stmt, error) { return statement{c, query}, nil }
func (c connection) Close() error {
	for _, f := range c.functions {
		f.Release()
	}
	return nil
}
func (c connection) Begin() (driver.Tx, error) { return c, c.run("BEGIN IMMEDIATE") }
func (c connection) Commit() error             { return c.run("COMMIT") }
func (c connection) Rollback() error           { return c.run("ROLLBACK") }
func (c connection) run(query string) (err error) {
	defer sqlError(&err)
	c.db.Call("run", query)
	return nil
}

func sqlError(err *error) {
	if v := recover(); v != nil {
		if e, ok := v.(js.Error); ok {
			*err = fmt.Errorf("sqlite: %s", e.Error())
			return
		}
		panic(v)
	}
}
func (statement) Close() error  { return nil }
func (statement) NumInput() int { return -1 }
func params(args []driver.Value) []any {
	out := make([]any, len(args))
	for i, value := range args {
		if b, ok := value.([]byte); ok {
			array := js.Global().Get("Uint8Array").New(len(b))
			js.CopyBytesToJS(array, b)
			out[i] = array
		} else {
			out[i] = value
		}
	}
	return out
}
func (s statement) Exec(args []driver.Value) (_ driver.Result, err error) {
	defer sqlError(&err)
	if len(args) == 0 {
		// Unbound migration scripts can contain more than one statement.
		s.db.Call("run", s.query)
	} else {
		s.db.Call("run", s.query, params(args))
	}
	return driver.RowsAffected(s.db.Call("getRowsModified").Int()), nil
}
func (s statement) Query(args []driver.Value) (_ driver.Rows, err error) {
	defer sqlError(&err)
	stmt := s.db.Call("prepare", s.query, params(args))
	columns := stmt.Call("getColumnNames")
	names := make([]string, columns.Length())
	for i := range names {
		names[i] = columns.Index(i).String()
	}
	return cursor{stmt, names}, nil
}
func (r cursor) Columns() []string  { return r.names }
func (r cursor) Close() (err error) { defer sqlError(&err); r.stmt.Call("free"); return nil }
func (r cursor) Next(dest []driver.Value) (err error) {
	defer sqlError(&err)
	if !r.stmt.Call("step").Bool() {
		return io.EOF
	}
	values := r.stmt.Call("get")
	for i := range dest {
		v := values.Index(i)
		switch v.Type() {
		case js.TypeNull:
			dest[i] = nil
		case js.TypeNumber:
			n := v.Float()
			if math.Trunc(n) == n {
				dest[i] = int64(n)
			} else {
				dest[i] = n
			}
		case js.TypeString:
			dest[i] = v.String()
		default:
			data := make([]byte, v.Length())
			js.CopyBytesToGo(data, v)
			dest[i] = data
		}
	}
	return nil
}
