#!/bin/bash
# Setup arra-oracle-v3
# Note: frontend/ is the Studio web UI (moved in from ui-oracle apps/studio on 2026-12-06).
set -e

echo "🔧 Installing root dependencies..."
bun install

echo "🗄️ Setting up database..."
mkdir -p ~/.oracle
bun run db:push  # Creates/updates tables from schema

echo "🔨 Typechecking..."
bun run build

echo ""
echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "  bun run server     # Start HTTP server"
echo "  bun test           # Run tests"
echo ""
