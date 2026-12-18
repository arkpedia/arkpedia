// Only the main application can authorize this page against live Admin settings.
export default function OperatorBuild() { return null; }
export const getStaticProps = async () => ({ notFound: true });
