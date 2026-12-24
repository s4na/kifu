package item

// Stores groups independent ports for wiring. Each operation uses only its own port.
type Stores struct {
	Read       ReadStore
	Navigation BrowseStore
	Edit       EditStore
	Board      MoveStore
	Order      OrderStore
	Work       WorkStore
}

type Service struct {
	//declscope:shared // Item use cases select their own port from the injected stores.
	stores Stores
	Users  []string
}

func New(stores Stores) Service { return Service{stores: stores} }
