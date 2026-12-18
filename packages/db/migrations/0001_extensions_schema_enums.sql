-- PostgreSQL grants EXECUTE on every new function to PUBLIC. Turn that off for everything this role creates,
-- so a function is callable by signed-in users only when a migration grants it explicitly.
alter default privileges revoke execute on functions from public;

create schema if not exists app;

create type app.user_role as enum ('superadmin','manager','teamlead','coordinator');
create type app.user_status as enum ('active','inactive');
create type app.company_visibility as enum ('unpublished','published');
create type app.approval_state as enum ('draft','pending_approval','returned','rejected','approved');
create type app.engagement_status as enum ('identified','contacted','in_discussion','participation_confirmed','on_hold','closed','converted');
create type app.conversion_state as enum ('none','requested','converted');
create type app.activity_type as enum ('call','email','meeting','message','other','system');
create type app.approval_action as enum ('submit','resubmit','approve','return','reject');
create type app.opportunity_status as enum ('draft','pending_review','returned','published');
create type app.review_action as enum ('submit','approve','return');
create type app.employment_type as enum ('full_time','internship','internship_ppo');
create type app.application_outcome as enum ('active','rejected');
create type app.drive_mode as enum ('onsite','online');
create type app.lead_source as enum ('alumni_referral','cold_outreach','recruiter_inbound','previous_year_partner','career_fair','other');
create type app.doc_type as enum ('resume','class10_marksheet','class12_marksheet','semester_marksheets','photo_id','cover_letter','portfolio');
create type app.industry as enum ('professional_services','it_services','consulting_technology','banking_finance','manufacturing','legal_services','education','other');

create sequence app.seq_engagement start 1001;
create sequence app.seq_opportunity start 101;
create sequence app.seq_drive start 1;
create sequence app.seq_application start 1;

create function app.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
