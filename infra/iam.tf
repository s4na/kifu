resource "google_service_account" "runtime" {
  account_id   = "kifu-runtime"
  display_name = "Kifu Cloud Run runtime"
  depends_on   = [google_project_service.api]
}

resource "google_project_iam_member" "database" {
  project = var.project_id
  role    = "roles/datastore.user"
  member  = google_service_account.runtime.member
  condition {
    title      = "kifu_database"
    expression = "resource.name == 'projects/${var.project_id}/databases/${google_firestore_database.tasks.name}'"
  }
}

resource "google_storage_bucket_iam_member" "attachments" {
  bucket = google_storage_bucket.attachments.name
  role   = "roles/storage.objectUser"
  member = google_service_account.runtime.member
}

resource "google_secret_manager_secret_iam_member" "config" {
  secret_id = google_secret_manager_secret.config.id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.runtime.member
}
