-- Runs once, when the local Postgres volume is created.
-- Integration tests rebuild this database's schema: never point them at `ranked`.
CREATE DATABASE ranked_test;
