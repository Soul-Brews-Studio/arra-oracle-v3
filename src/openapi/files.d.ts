/** `import path from './x.gz' with { type: 'file' }`: the path of the file, which the bundler copies along. */
declare module '*.gz' {
  const path: string;
  export default path;
}
