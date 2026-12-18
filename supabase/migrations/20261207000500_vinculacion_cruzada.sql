-- Vinculación cruzada: si los dos crearon un espacio, cualquiera puede escribir
-- el código del otro. El espacio vacío de quien lo canjea (solo él, sin vincular)
-- se elimina y se une al de su pareja. Un espacio ya vinculado nunca se toca.

create or replace function public.redeem_invitation(p_code text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_inv public.invitations;
  v_failed int;
  v_own_couple uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  -- Máximo 10 intentos fallidos por hora.
  select count(*) into v_failed from public.invitation_attempts
  where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_failed >= 10 then
    raise exception 'TOO_MANY_ATTEMPTS' using errcode = 'P0001';
  end if;

  select cm.couple_id into v_own_couple
  from public.couple_members cm
  where cm.user_id = v_uid;

  -- Solo se puede abandonar un espacio propio sin vincular y sin nadie más.
  if v_own_couple is not null and (
       exists (select 1 from public.couples c where c.id = v_own_couple and c.linked_at is not null)
       or (select count(*) from public.couple_members where couple_id = v_own_couple) > 1
     ) then
    raise exception 'ALREADY_IN_COUPLE' using errcode = 'P0001';
  end if;

  select * into v_inv from public.invitations where code = v_code for update;

  if not found or v_inv.redeemed_at is not null then
    insert into public.invitation_attempts (user_id) values (v_uid);
    return json_build_object('error', 'INVITE_INVALID');
  end if;
  if v_inv.expires_at <= now() then
    insert into public.invitation_attempts (user_id) values (v_uid);
    return json_build_object('error', 'INVITE_EXPIRED');
  end if;
  if v_inv.created_by = v_uid or v_inv.couple_id = v_own_couple then
    raise exception 'INVITE_OWN' using errcode = 'P0001';
  end if;

  -- Borra el espacio vacío propio (en cascada: su membresía y sus códigos).
  if v_own_couple is not null then
    delete from public.couples where id = v_own_couple;
  end if;

  -- El trigger enforce_couple_capacity lanza COUPLE_FULL si ya hay 2.
  insert into public.couple_members (couple_id, user_id) values (v_inv.couple_id, v_uid);

  update public.invitations
     set redeemed_by = v_uid, redeemed_at = now()
   where id = v_inv.id;

  update public.couples set linked_at = now() where id = v_inv.couple_id;

  -- Limpia intentos fallidos previos al tener éxito.
  delete from public.invitation_attempts where user_id = v_uid;

  return json_build_object('couple_id', v_inv.couple_id);
end;
$$;

revoke all on function public.redeem_invitation(text) from public, anon;
grant execute on function public.redeem_invitation(text) to authenticated;
