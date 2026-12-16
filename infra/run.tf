locals {
  image = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}/kifu"
}

resource "google_cloud_run_v2_service" "kifu" {
  count                = var.release == null ? 0 : 1
  name                 = "kifu"
  location             = var.region
  invoker_iam_disabled = false
  deletion_protection  = false

  scaling {
    min_instance_count = 0
    max_instance_count = 1
  }

  template {
    service_account = google_service_account.runtime.email
    containers {
      image = "${local.image}@${var.release.image_digest}"
      resources {
        cpu_idle = true
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "KIFU_FIRESTORE_DATABASE"
        value = google_firestore_database.tasks.name
      }
      env {
        name  = "KIFU_GCS_BUCKET"
        value = google_storage_bucket.attachments.name
      }
      env {
        name = "KIFU_CONFIG_YAML"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.config.secret_id
            version = tostring(var.release.config_version)
          }
        }
      }
    }
  }
  depends_on = [
    google_project_iam_member.database,
    google_storage_bucket_iam_member.attachments,
    google_secret_manager_secret_iam_member.config,
  ]
}
