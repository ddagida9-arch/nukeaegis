// Type declaration used only by tsconfig.test.json (Next.js provides its own for the app build).
declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
