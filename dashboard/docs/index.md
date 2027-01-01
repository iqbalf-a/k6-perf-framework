# k6 Perf Framework

A k6 framework for load testing multiple BPs (Business Processes).

## Key Features

| Feature | Description |
|---------|-------------|
| **Multi-BP & multi-channel** | One scenario runs several Business Processes with automatic VU distribution |
| **Ready-made metrics** | `trx_duration`, `trx_count_pass/fail`, and `api_duration` are recorded automatically with complete tags |
| **Performance Studio** | A web dashboard to build scripts and scenarios, run tests, and analyze their CSVs without Prometheus. Reads a 1.8 GB file in ~30 seconds |
| **Extract & batch** | Extract response values into the session and send parallel requests without boilerplate |

## Introduction

- [Getting Started](getting-started): setup, prerequisites, project structure
- [Running Tests](running-tests): `k6perf` parameters and usage examples
- [Folder Structure](folder-structure): complete directory layout

## Framework Guide

- [Scripts Module](framework/script-generator): build, test, and save scripts in the dashboard
- [Add a BP](framework/add-bp): create a new Business Process
- [Add a Channel](framework/add-channel): set up a new channel from the template
- [Import cURL & HAR](framework/import): create scripts from browser recordings
- [Scripting Reference](framework/reference): every `runScript()` and `api()` option, and helper functions
- [Extract & Batch](framework/extract-batch): extract response data and send parallel requests
- [Variable Sources](framework/variable-sources): where data comes from: CSV, session, parameter
- [Auth](framework/auth): token authentication patterns
- [Handling Failed Transactions](framework/transaction-fail): automatic behavior when an API fails

## Observability

- [k6 Dashboard](observability/k6-dashboard): setup and contents of the dashboard
- [Grafana Stack](observability/grafana): Prometheus + Loki + Grafana integration
