mock_provider "google" {}

variables {
  project_id = "kifu-example"
}

run "foundation_only" {
  command = plan

  assert {
    condition     = length(google_cloud_run_v2_service.kifu) == 0 && output.service_url == null
    error_message = "The foundation must not deploy an image."
  }
  assert {
    condition     = google_firestore_database.tasks.name == "(default)" && google_firestore_database.tasks.delete_protection_state == "DELETE_PROTECTION_ENABLED"
    error_message = "Use a protected default database."
  }
  assert {
    condition     = google_storage_bucket.attachments.public_access_prevention == "enforced" && google_storage_bucket.attachments.uniform_bucket_level_access && !google_storage_bucket.attachments.force_destroy
    error_message = "Attachments must remain private and protected."
  }
}

run "private_release" {
  command = plan
  variables {
    region = "asia-northeast1"
    release = {
      image_digest   = "sha256:${sha256("example")}"
      config_version = 3
    }
  }
  assert {
    condition     = !google_cloud_run_v2_service.kifu[0].invoker_iam_disabled && google_cloud_run_v2_service.kifu[0].scaling[0].min_instance_count == 0 && google_cloud_run_v2_service.kifu[0].scaling[0].max_instance_count == 1 && google_cloud_run_v2_service.kifu[0].template[0].containers[0].resources[0].cpu_idle
    error_message = "Keep IAM checks, request billing and scale-to-zero enabled."
  }
  assert {
    condition     = google_cloud_run_v2_service.kifu[0].template[0].containers[0].image == "asia-northeast1-docker.pkg.dev/kifu-example/kifu/kifu@sha256:${sha256("example")}"
    error_message = "The service must use the selected project's pinned regional image."
  }
}

run "reject_mutable_tag" {
  command = plan
  variables {
    release = {
      image_digest   = "latest"
      config_version = 1
    }
  }
  expect_failures = [var.release]
}
