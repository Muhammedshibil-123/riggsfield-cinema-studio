begin;

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on table
  public.projects, public.generations, public.user_settings
  to authenticated;

grant select (id, name, created_at, last_used_at), delete on table
  public.mcp_tokens to authenticated;

grant select, insert, update, delete on table
  public.projects, public.generations, public.user_settings,
  public.api_keys, public.mcp_tokens
  to service_role;

commit;
