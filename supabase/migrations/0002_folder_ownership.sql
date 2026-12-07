begin;

alter table public.projects
  add constraint projects_owner_id_unique unique (user_id, id),
  add constraint projects_parent_owner foreign key (user_id, parent_id)
    references public.projects (user_id, id) deferrable initially deferred;

alter table public.generations
  add constraint generations_project_owner foreign key (user_id, project_id)
    references public.projects (user_id, id) deferrable initially deferred;

commit;
