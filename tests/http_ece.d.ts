declare module "http_ece" {
  const ece: {
    decrypt(
      body: Buffer,
      options: { version: string; privateKey: unknown; authSecret: Buffer },
    ): Buffer;
  };
  export default ece;
}
