--
-- PostgreSQL database dump
--

\restrict 9VqhFqEFhhenhydulRSRTo8Yk7mlHNSVRw2dYF9sRNhpCm7HK3FTFKX1Uvxk63S

-- Dumped from database version 17.12
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: current_user_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_user_role() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select role
  from public.profiles
  where id = (select auth.uid())
  limit 1;
$$;


--
-- Name: is_active_publisher(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_active_publisher() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and is_active = true
  );
$$;


--
-- Name: is_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and is_active = true
  );
$$;


--
-- Name: log_record_changes(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.log_record_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  current_user_id uuid;
  target_id uuid;
begin
  current_user_id := auth.uid();

  if tg_op = 'DELETE' then
    target_id := old.id;

    insert into public.audit_logs (
      user_id, action, record_type, record_id
    )
    values (
      current_user_id, 'delete', tg_table_name, target_id
    );

    return old;
  end if;

  target_id := new.id;

  insert into public.audit_logs (
    user_id, action, record_type, record_id
  )
  values (
    current_user_id,
    lower(tg_op),
    tg_table_name,
    target_id
  );

  return new;
end;
$$;


--
-- Name: review_deletion_request(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_deletion_request(request_id uuid, decision text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  deletion_record public.deletion_requests%rowtype;
begin
  -- Only active administrators can review requests.
  if not public.is_admin() then
    raise exception 'Only administrators can review deletion requests.';
  end if;

  if decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision.';
  end if;

  -- Lock the request while it is being reviewed.
  select *
  into deletion_record
  from public.deletion_requests
  where id = request_id
    and status = 'pending'
  for update;

  if not found then
    raise exception 'Request not found or already reviewed.';
  end if;

  if decision = 'approved' then
    if deletion_record.record_type = 'contact' then
      -- Do not delete contacts that still have visit history.
      if exists (
        select 1
        from public.visits
        where contact_id = deletion_record.record_id
      ) then
        raise exception 'This contact has visit records. Delete those first.';
      end if;

      delete from public.contacts
      where id = deletion_record.record_id;

    elsif deletion_record.record_type = 'visit' then
      delete from public.visits
      where id = deletion_record.record_id;
    end if;

    if not found then
      raise exception 'The requested record no longer exists.';
    end if;
  end if;

  update public.deletion_requests
  set
    status = decision,
    reviewed_by = auth.uid(),
    reviewed_at = now()
  where id = request_id;
end;
$$;


--
-- Name: rls_auto_enable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rls_auto_enable() RETURNS event_trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
          RAISE;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


--
-- Name: set_record_updated_by(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_record_updated_by() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    action text NOT NULL,
    record_type text NOT NULL,
    record_id uuid,
    details jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: congregation_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.congregation_settings (
    id smallint DEFAULT 1 NOT NULL,
    congregation_name text NOT NULL,
    logo_path text,
    default_language text DEFAULT 'en'::text NOT NULL,
    date_format text DEFAULT 'DD/MM/YYYY'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT congregation_settings_id_check CHECK ((id = 1))
);


--
-- Name: contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contacts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    legacy_contact_id text,
    contact_name text NOT NULL,
    age integer,
    province text,
    city text,
    address text,
    latitude double precision,
    longitude double precision,
    image_path text,
    assigned_publisher_id uuid,
    bible_study boolean DEFAULT false NOT NULL,
    created_by uuid,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_archived boolean DEFAULT false NOT NULL
);


--
-- Name: deletion_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.deletion_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    record_type text NOT NULL,
    record_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    reason text,
    status text DEFAULT 'pending'::text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT deletion_requests_record_type_check CHECK ((record_type = ANY (ARRAY['contact'::text, 'visit'::text]))),
    CONSTRAINT deletion_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);


--
-- Name: groups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid NOT NULL,
    full_name text NOT NULL,
    role text DEFAULT 'publisher'::text NOT NULL,
    group_id uuid,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    theme_preference text DEFAULT 'system'::text NOT NULL,
    accent_color text DEFAULT '#2563EB'::text NOT NULL,
    CONSTRAINT profiles_accent_color_check CHECK ((accent_color ~ '^#[0-9A-Fa-f]{6}$'::text)),
    CONSTRAINT profiles_role_check CHECK ((role = ANY (ARRAY['publisher'::text, 'admin'::text]))),
    CONSTRAINT profiles_theme_preference_check CHECK ((theme_preference = ANY (ARRAY['light'::text, 'dark'::text, 'system'::text])))
);


--
-- Name: territories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.territories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    legacy_territory_id text,
    name text NOT NULL,
    group_id uuid,
    city_id uuid,
    map_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: visit_participants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.visit_participants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    visit_id uuid NOT NULL,
    publisher_id uuid,
    participant_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.visits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    legacy_visit_id text,
    contact_id uuid NOT NULL,
    date_visited date NOT NULL,
    topic text,
    bible_text text,
    remarks text,
    created_by uuid,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: cities cities_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cities
    ADD CONSTRAINT cities_name_key UNIQUE (name);


--
-- Name: cities cities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cities
    ADD CONSTRAINT cities_pkey PRIMARY KEY (id);


--
-- Name: congregation_settings congregation_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.congregation_settings
    ADD CONSTRAINT congregation_settings_pkey PRIMARY KEY (id);


--
-- Name: contacts contacts_legacy_contact_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_legacy_contact_id_key UNIQUE (legacy_contact_id);


--
-- Name: contacts contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_pkey PRIMARY KEY (id);


--
-- Name: deletion_requests deletion_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deletion_requests
    ADD CONSTRAINT deletion_requests_pkey PRIMARY KEY (id);


--
-- Name: groups groups_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.groups
    ADD CONSTRAINT groups_name_key UNIQUE (name);


--
-- Name: groups groups_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.groups
    ADD CONSTRAINT groups_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: territories territories_legacy_territory_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.territories
    ADD CONSTRAINT territories_legacy_territory_id_key UNIQUE (legacy_territory_id);


--
-- Name: territories territories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.territories
    ADD CONSTRAINT territories_pkey PRIMARY KEY (id);


--
-- Name: visit_participants visit_participants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visit_participants
    ADD CONSTRAINT visit_participants_pkey PRIMARY KEY (id);


--
-- Name: visits visits_legacy_visit_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_legacy_visit_id_key UNIQUE (legacy_visit_id);


--
-- Name: visits visits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_pkey PRIMARY KEY (id);


--
-- Name: congregation_settings congregation_settings_updated_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER congregation_settings_updated_at_trigger BEFORE UPDATE ON public.congregation_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: contacts contacts_audit_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER contacts_audit_trigger AFTER INSERT OR DELETE OR UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.log_record_changes();


--
-- Name: contacts contacts_updated_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER contacts_updated_at_trigger BEFORE UPDATE ON public.contacts FOR EACH ROW EXECUTE FUNCTION public.set_record_updated_by();


--
-- Name: profiles profiles_updated_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_updated_at_trigger BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: territories territories_updated_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER territories_updated_at_trigger BEFORE UPDATE ON public.territories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: visits visits_audit_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER visits_audit_trigger AFTER INSERT OR DELETE OR UPDATE ON public.visits FOR EACH ROW EXECUTE FUNCTION public.log_record_changes();


--
-- Name: visits visits_updated_at_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER visits_updated_at_trigger BEFORE UPDATE ON public.visits FOR EACH ROW EXECUTE FUNCTION public.set_record_updated_by();


--
-- Name: audit_logs audit_logs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: contacts contacts_assigned_publisher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_assigned_publisher_id_fkey FOREIGN KEY (assigned_publisher_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: contacts contacts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: contacts contacts_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contacts
    ADD CONSTRAINT contacts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id);


--
-- Name: deletion_requests deletion_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deletion_requests
    ADD CONSTRAINT deletion_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.profiles(id);


--
-- Name: deletion_requests deletion_requests_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.deletion_requests
    ADD CONSTRAINT deletion_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id);


--
-- Name: profiles profiles_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: territories territories_city_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.territories
    ADD CONSTRAINT territories_city_id_fkey FOREIGN KEY (city_id) REFERENCES public.cities(id) ON DELETE SET NULL;


--
-- Name: territories territories_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.territories
    ADD CONSTRAINT territories_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE SET NULL;


--
-- Name: visit_participants visit_participants_publisher_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visit_participants
    ADD CONSTRAINT visit_participants_publisher_id_fkey FOREIGN KEY (publisher_id) REFERENCES public.profiles(id) ON DELETE SET NULL;


--
-- Name: visit_participants visit_participants_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visit_participants
    ADD CONSTRAINT visit_participants_visit_id_fkey FOREIGN KEY (visit_id) REFERENCES public.visits(id) ON DELETE CASCADE;


--
-- Name: visits visits_contact_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE RESTRICT;


--
-- Name: visits visits_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id);


--
-- Name: visits visits_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id);


--
-- Name: contacts Active publishers can add contacts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can add contacts" ON public.contacts FOR INSERT TO authenticated WITH CHECK ((( SELECT public.is_active_publisher() AS is_active_publisher) AND (created_by = ( SELECT auth.uid() AS uid))));


--
-- Name: visit_participants Active publishers can add participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can add participants" ON public.visit_participants FOR INSERT TO authenticated WITH CHECK (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: visits Active publishers can add visits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can add visits" ON public.visits FOR INSERT TO authenticated WITH CHECK ((( SELECT public.is_active_publisher() AS is_active_publisher) AND (created_by = ( SELECT auth.uid() AS uid))));


--
-- Name: contacts Active publishers can edit contacts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can edit contacts" ON public.contacts FOR UPDATE TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher)) WITH CHECK (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: visit_participants Active publishers can edit participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can edit participants" ON public.visit_participants FOR UPDATE TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher)) WITH CHECK (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: visits Active publishers can edit visits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can edit visits" ON public.visits FOR UPDATE TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher)) WITH CHECK (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: deletion_requests Active publishers can submit deletion requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can submit deletion requests" ON public.deletion_requests FOR INSERT TO authenticated WITH CHECK ((( SELECT public.is_active_publisher() AS is_active_publisher) AND (requested_by = ( SELECT auth.uid() AS uid)) AND (status = 'pending'::text) AND (reviewed_by IS NULL) AND (reviewed_at IS NULL)));


--
-- Name: cities Active publishers can view cities; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view cities" ON public.cities FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: congregation_settings Active publishers can view congregation settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view congregation settings" ON public.congregation_settings FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: contacts Active publishers can view contacts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view contacts" ON public.contacts FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: groups Active publishers can view groups; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view groups" ON public.groups FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: visit_participants Active publishers can view participants; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view participants" ON public.visit_participants FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: profiles Active publishers can view profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view profiles" ON public.profiles FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: territories Active publishers can view territories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view territories" ON public.territories FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: visits Active publishers can view visits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Active publishers can view visits" ON public.visits FOR SELECT TO authenticated USING (( SELECT public.is_active_publisher() AS is_active_publisher));


--
-- Name: cities Admins can manage cities; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage cities" ON public.cities TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: congregation_settings Admins can manage congregation settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage congregation settings" ON public.congregation_settings TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: groups Admins can manage groups; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage groups" ON public.groups TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: profiles Admins can manage publisher profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage publisher profiles" ON public.profiles FOR UPDATE TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: territories Admins can manage territories; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can manage territories" ON public.territories TO authenticated USING (( SELECT public.is_admin() AS is_admin)) WITH CHECK (( SELECT public.is_admin() AS is_admin));


--
-- Name: audit_logs Admins can view audit logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Admins can view audit logs" ON public.audit_logs FOR SELECT TO authenticated USING (( SELECT public.is_admin() AS is_admin));


--
-- Name: profiles Users can update own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.is_active_publisher() AS is_active_publisher))) WITH CHECK (((id = ( SELECT auth.uid() AS uid)) AND ( SELECT public.is_active_publisher() AS is_active_publisher) AND (role = ( SELECT public.current_user_role() AS current_user_role))));


--
-- Name: deletion_requests Users can view own requests and admins can view all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own requests and admins can view all" ON public.deletion_requests FOR SELECT TO authenticated USING (((requested_by = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin)));


--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: cities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;

--
-- Name: congregation_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.congregation_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

--
-- Name: deletion_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.deletion_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: groups; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: territories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.territories ENABLE ROW LEVEL SECURITY;

--
-- Name: visit_participants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.visit_participants ENABLE ROW LEVEL SECURITY;

--
-- Name: visits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict 9VqhFqEFhhenhydulRSRTo8Yk7mlHNSVRw2dYF9sRNhpCm7HK3FTFKX1Uvxk63S

