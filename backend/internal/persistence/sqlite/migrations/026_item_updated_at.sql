ALTER TABLE items ADD COLUMN updated_at TEXT;

-- Preserve unknown dates on legacy items instead of dating them to the upgrade.
UPDATE items SET updated_at = coalesce(
    (SELECT created_at FROM activity WHERE item_id=items.id
     AND action IN ('create','edit','move','check','uncheck','archive','restore','undo')
     ORDER BY id DESC LIMIT 1),
    nullif(archived_at,''), nullif(completed_at,''), nullif(created_at,'')
);

-- Item changes and their activity are committed together. Comments, reviews
-- and list preferences do not change the edited time.
CREATE TRIGGER item_updated_at AFTER INSERT ON activity
WHEN NEW.action IN ('create','edit','move','check','uncheck','archive','restore','undo')
BEGIN
    UPDATE items SET updated_at=NEW.created_at WHERE id=NEW.item_id;
END;
