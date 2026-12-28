# Project teams and permissions

Project owners and authorized administrators can manage project teams through
`/api/projects/:projectId/teams`. POST accepts a name, role and members array.
PATCH and DELETE operate on `/teams/:teamId`. Members are authenticated subject
identifiers. The project and member token must carry the same tenant ID.

Viewer membership grants read access. Editor membership adds project writes.
Admin membership adds team management and project deletion. Multiple memberships
use the highest role. Signed project scopes and global API credentials retain
their existing access. Team changes take effect on subsequent requests.

Teams use the existing workspace persistence layer. PostgreSQL workspace
installations store records in workspace tables. JSON installations store them
under `data/access/:projectId/teams.json`. Back up and migrate these files with
the application volume. A project must have a tenant ID for team membership to
grant access. The built-in registration flow creates separate tenants per user.
An identity provider issuing verified shared tenant claims is needed for
multi-user teams in that configuration.

Team management is available through the API. The current UI has no team
management screen.
