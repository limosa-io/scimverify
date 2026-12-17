# Docker

Use `ghcr.io/limosa-io/scimverify:cli` to run a verification suite once. The container exits with status 0 on success and a nonzero status on failure. In Testcontainers, wait for the process to exit and check its exit code.

The `:latest` tag starts the long-running web server. Both `:cli` and `:latest` follow the main branch. For repeatable builds, use `:cli-X.Y.Z` for the verifier or `:X.Y.Z` for the server, replacing `X.Y.Z` with a release version published with Docker support.

## Environment variables

| Variable                | Required | Description                                                             |
| ----------------------- | :------: | ----------------------------------------------------------------------- |
| `AUTH_HEADER`           | Conditional | Authorization header unless YAML includes a custom header                                                    |
| `BASE_URL`              |   Yes    | Base URL of the SCIM server                                             |
| `CONFIG_FILE`           |    No    | Path to YAML configuration file                                         |
| `CONFIG`                |   No\*   | YAML configuration                                                      |
| `HAR_FILE_NAME`         |    No    | Path to write HAR file output                                           |
| `SKIP_TLS_VERIFICATION` |    No    | Set non-empty value when running a server with self-signed certificates |

\* `CONFIG` is required when `CONFIG_FILE` is not set

## Example command

Save the example below as `config.yaml`. Set `BASE_URL` to a test SCIM endpoint reachable from the container and `AUTH_HEADER` to its authorization header in your shell. The suite can create, modify and delete resources. Treat the HAR file as sensitive because it includes request headers.

```sh
mkdir -p output
docker run --rm \
    -e CONFIG_FILE=/app/config.yaml \
    -e AUTH_HEADER \
    -e BASE_URL \
    -e HAR_FILE_NAME=/output/output.har \
    -v "$PWD/config.yaml:/app/config.yaml:ro" \
    -v "$PWD/output:/output" \
    ghcr.io/limosa-io/scimverify:cli
```

To build from source, run `docker build -f Dockerfile.cli -t scimverify:local-cli .` from the repository root and use `scimverify:local-cli` in the command above.

## Example configuration

```yaml
detectSchema: true
detectResourceTypes: true

users:
  enabled: true
  operations:
    - GET
    - POST
    - PUT
    - PATCH
    - DELETE
  sortAttributes:
    - userName

  filter_tests:
    - filter: userName eq "bjensen"
      user_schema:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:User" },
                },
              "urn:ietf:params:scim:schemas:core:2.0:User":
                {
                  "type": "object",
                  "properties":
                    { "userName": { "type": "string", "const": "bjensen" } },
                  "required": ["userName"],
                  "additionalProperties": true,
                },
            },
          "required": ["schemas", "urn:ietf:params:scim:schemas:core:2.0:User"],
          "additionalProperties": true,
        }

  post_tests:
    - request:
        {
          "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
          "userName": "barbara jensen",
          "emails": [{ "value": "barbara.jensen@example.com" }],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:User" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:User":
                {
                  "type": "object",
                  "properties":
                    {
                      "userName":
                        { "type": "string", "const": "barbara jensen" },
                      "emails":
                        {
                          "type": "array",
                          "items":
                            {
                              "type": "object",
                              "properties":
                                {
                                  "value":
                                    {
                                      "type": "string",
                                      "const": "barbara.jensen@example.com",
                                    },
                                },
                            },
                        },
                    },
                  "required": ["userName"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:User"],
          "additionalProperties": true,
        }
    - request:
        {
          "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
          "userName": "bjensen",
          "emails": [{ "value": "barbara.jensen@example.com" }],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:User" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:User":
                {
                  "type": "object",
                  "properties":
                    {
                      "userName": { "type": "string", "const": "bjensen" },
                      "emails":
                        {
                          "type": "array",
                          "items":
                            {
                              "type": "object",
                              "properties":
                                {
                                  "value":
                                    {
                                      "type": "string",
                                      "const": "barbara.jensen@example.com",
                                    },
                                },
                            },
                        },
                    },
                  "required": ["userName", "emails"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:User"],
          "additionalProperties": true,
        }

  put_tests:
    - id: AUTO
      request:
        {
          "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
          "userName": "bdoe",
          "emails": [{ "value": "barbara.jensen@example.com" }],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:User" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:User":
                {
                  "type": "object",
                  "properties":
                    {
                      "userName": { "type": "string", "const": "bdoe" },
                      "emails":
                        {
                          "type": "array",
                          "items":
                            {
                              "type": "object",
                              "properties":
                                {
                                  "value":
                                    {
                                      "type": "string",
                                      "const": "barbara.jensen@example.com",
                                    },
                                },
                            },
                        },
                    },
                  "required": ["userName"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:User"],
          "additionalProperties": true,
        }

  patch_tests:
    - id: AUTO
      request:
        {
          "schemas": ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          "Operations":
            [{ "op": "replace", "path": "userName", "value": "JohnDoe" }],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:User" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:User":
                {
                  "type": "object",
                  "properties":
                    { "userName": { "type": "string", "const": "JohnDoe" } },
                  "required": ["userName"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:User"],
          "additionalProperties": true,
        }
  delete_tests:
    - id: AUTO

groups:
  enabled: true
  operations:
    - GET
    - POST
    - PUT
    - PATCH
    - DELETE
  sortAttributes:
    - displayName

  post_tests:
    - request:
        {
          "schemas": ["urn:ietf:params:scim:schemas:core:2.0:Group"],
          "displayName": "TestGroup",
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:Group" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:Group":
                {
                  "type": "object",
                  "properties":
                    {
                      "displayName": { "type": "string", "const": "TestGroup" },
                    },
                  "required": ["displayName"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:Group"],
          "additionalProperties": true,
        }
    - request:
        {
          "schemas": ["urn:ietf:params:scim:schemas:core:2.0:Group"],
          "displayName": "Engineering",
          "members": [{ "value": "AUTO" }],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:Group" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:Group":
                {
                  "type": "object",
                  "properties":
                    {
                      "displayName":
                        { "type": "string", "const": "Engineering" },
                      "members":
                        {
                          "type": "array",
                          "items":
                            {
                              "type": "object",
                              "properties": { "value": { "type": "string" } },
                            },
                        },
                    },
                  "required": ["displayName", "members"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:Group"],
          "additionalProperties": true,
        }

  put_tests:
    - id: AUTO
      request:
        {
          "schemas": ["urn:ietf:params:scim:schemas:core:2.0:Group"],
          "displayName": "UpdatedGroup",
          "members": [{ "value": "AUTO" }],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:Group" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:Group":
                {
                  "type": "object",
                  "properties":
                    {
                      "displayName":
                        { "type": "string", "const": "UpdatedGroup" },
                      "members":
                        {
                          "type": "array",
                          "items":
                            {
                              "type": "object",
                              "properties": { "value": { "type": "string" } },
                            },
                        },
                    },
                  "required": ["displayName", "members"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["urn:ietf:params:scim:schemas:core:2.0:Group", "schemas"],
          "additionalProperties": true,
        }

  patch_tests:
    - id: AUTO
      request:
        {
          "schemas": ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          "Operations":
            [
              {
                "op": "replace",
                "path": "displayName",
                "value": "NewGroupName",
              },
            ],
        }
      response:
        {
          "type": "object",
          "properties":
            {
              "schemas":
                {
                  "type": "array",
                  "items": { "type": "string" },
                  "contains":
                    { "const": "urn:ietf:params:scim:schemas:core:2.0:Group" },
                },
              "id": { "type": "string" },
              "meta": { "type": "object" },
              "urn:ietf:params:scim:schemas:core:2.0:Group":
                {
                  "type": "object",
                  "properties":
                    {
                      "displayName":
                        { "type": "string", "const": "NewGroupName" },
                    },
                  "required": ["displayName"],
                  "additionalProperties": true,
                },
            },
          "required":
            ["schemas", "id", "urn:ietf:params:scim:schemas:core:2.0:Group"],
          "additionalProperties": true,
        }
  delete_tests:
    - id: AUTO
```
