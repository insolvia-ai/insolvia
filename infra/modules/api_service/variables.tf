variable "project" {
  description = "Project slug, used in resource names."
  type        = string
  default     = "insolvia"
}

variable "environment" {
  description = "Infra environment name (staging, prod), used in resource names."
  type        = string
}

# Deliberately separate from `environment`: infra directories are named
# staging/prod (insolvia-<thing>-<env> convention), but the service validates
# INSOLVIA_ENV against local|staging|production — "prod" would crash it at
# startup. See services/api/src/insolvia_api/core/config.py.
variable "insolvia_env" {
  description = "Value of the INSOLVIA_ENV variable the service reads (staging or production)."
  type        = string

  validation {
    condition     = contains(["staging", "production"], var.insolvia_env)
    error_message = "insolvia_env must be \"staging\" or \"production\" — the service rejects anything else."
  }
}

# ADR 0031: FastAPI's /docs page and /openapi.json. Served on staging as the
# API's reference; prod turns it off because the API is not public. No
# default, so each environment says which it is.
variable "api_docs" {
  description = "Serve /docs and /openapi.json (written to SSM as API_DOCS)."
  type        = bool
}

variable "domain_name" {
  description = "Fully-qualified hostname the API serves (e.g. staging-api.insolvia.ai)."
  type        = string
}

variable "hosted_zone_id" {
  description = "Route53 hosted zone ID for insolvia.ai."
  type        = string
}

variable "acm_certificate_arn" {
  description = "ARN of the *.insolvia.ai ACM certificate. Must live in the API's own region (REGIONAL endpoint — see the custom-domain note in main.tf)."
  type        = string
}

variable "ecr_repository_url" {
  description = "URL of the shared insolvia-api repository (created in insolvia-services' infra/envs/shared, looked up by the env root). Shared across environments so prod can deploy the exact digest staging validated — see the container-repository note in main.tf."
  type        = string
}

variable "image_tag" {
  description = "Moving per-environment marker tag CI repoints at each deploy ('staging' / 'prod'). Only the first-apply seed for the Lambda; every later deploy sets image_uri by digest."
  type        = string
  default     = "latest"
}

variable "tags" {
  description = "Common tags applied to all resources."
  type        = map(string)
  default     = {}
}

# ADR 0030: the backend Lambdas run in the private subnets (modules/network),
# where the database is. null = no VPC (dev, which has no database in AWS).
variable "vpc_config" {
  description = "subnet_ids and security_group_ids for the Lambda (modules/network's lambda_vpc_config), or null for none."
  type = object({
    subnet_ids         = list(string)
    security_group_ids = list(string)
  })
  default = null
}
