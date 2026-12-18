CREATE TABLE item_orders (
    scope TEXT NOT NULL,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    position TEXT NOT NULL COLLATE BINARY,
    PRIMARY KEY(scope, item_id),
    UNIQUE(scope, position)
);

-- Preserve positions from the first manual-order schema in the base lists.
INSERT INTO item_orders(scope, item_id, position)
SELECT CASE WHEN kind='issue' THEN 'issues' ELSE 'sidebar' END,
       id, printf('%019d5',list_order)
FROM items WHERE list_order IS NOT NULL;
DROP INDEX items_list_order;
ALTER TABLE items DROP COLUMN list_order;

CREATE TRIGGER remove_scoped_order AFTER DELETE ON scoped_views
BEGIN
    DELETE FROM item_orders WHERE scope='scoped:' || OLD.id;
END;

CREATE INDEX items_default_position ON items(printf('%019d5',id));
