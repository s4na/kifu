ALTER TABLE items ADD COLUMN list_order INTEGER;
CREATE INDEX items_list_order ON items (coalesce(list_order,id));
