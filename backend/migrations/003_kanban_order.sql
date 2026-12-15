ALTER TABLE items ADD COLUMN board_order INTEGER;
CREATE INDEX items_board ON items (status, board_order, id) WHERE kind = 'issue';
