variable "project_id" {
  description = "Existing dedicated Google Cloud project with billing enabled."
  type        = string
  nullable    = false
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Provide a Google Cloud project ID, not a number or a URL."
  }
}

variable "region" {
  description = "Region for all data and compute. Choose before creating Firestore."
  type        = string
  default     = "us-central1"
  nullable    = false
  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a single region such as us-central1 or asia-northeast1."
  }
}

variable "release" {
  description = "Deploy a cloud-compatible Kifu image only after publishing it and a config secret version."
  type = object({
    image_digest   = string
    config_version = number
  })
  default = null
  validation {
    condition = var.release == null ? true : (
      can(regex("^sha256:[0-9a-f]{64}$", var.release.image_digest)) &&
      try(var.release.config_version >= 1 && floor(var.release.config_version) == var.release.config_version, false)
    )
    error_message = "Use a sha256 image digest and a positive integer secret version."
  }
}
