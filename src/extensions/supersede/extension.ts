// Marks a document as superseded by another, and the chains. ORACLE_DISABLE_EXTENSION=supersede unmounts its routes (404).
import { defineExtension } from '../define.ts';

export default defineExtension({ name: 'supersede', what: 'marks a document as superseded by another, and the chains' });
