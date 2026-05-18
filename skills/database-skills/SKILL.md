---
name: database-management-skills
description: Expert-level database management, optimization, and scaling guidelines for MySQL, PostgreSQL, Vitess, and PlanetScale.
agent: Agent 4
version: 1.0
---

# Database Management — Agent Skill File

## Purpose
This skill file provides deep technical knowledge for managing, optimizing, and scaling various database systems. It includes best practices for schema design, query optimization, and infrastructure management.

## Core Databases Supported

### 1. PostgreSQL
- **Focus**: Advanced indexing, JSONB performance, and transactional integrity.
- **Reference**: `references/postgres/`

### 2. MySQL / Vitess
- **Focus**: Sharding, horizontal scaling, and high availability.
- **Reference**: `references/mysql/`, `references/vitess/`

### 3. PlanetScale / Serverless DBs
- **Focus**: Branching workflows, non-blocking schema changes, and edge database performance.
- **Reference**: `references/neki/` (PlanetScale specific logic)

## Key Best Practices

- **Schema Migrations**: Use non-blocking migrations where possible (e.g., PlanetScale's branching or Vitess's Online DDL).
- **Indexing**: Always analyze query plans (`EXPLAIN ANALYZE`) before adding indexes. Use composite indexes strategically.
- **Connection Pooling**: Use pgbouncer for Postgres or Vitess's built-in pooling for MySQL to handle high concurrency.
- **Observability**: Monitor slow query logs and buffer pool hit rates to identify bottlenecks.

## Usage
Refer to the documentation and examples in `skills/database-skills/references/` for specific implementation patterns and CLI commands.
