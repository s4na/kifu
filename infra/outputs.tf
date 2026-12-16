output "image" {
  value = local.image
}
output "config_secret" {
  value = google_secret_manager_secret.config.secret_id
}
output "attachments_bucket" {
  value = google_storage_bucket.attachments.name
}
output "service_url" {
  value = one(google_cloud_run_v2_service.kifu[*].uri)
}
