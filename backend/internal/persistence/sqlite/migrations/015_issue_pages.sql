CREATE INDEX items_navigation ON items(id) WHERE kind != 'issue';
CREATE INDEX items_status ON items(status, id) WHERE kind = 'issue';
CREATE INDEX items_archive ON items(id) WHERE kind = 'issue' AND coalesce(archived_at,'')!='';
