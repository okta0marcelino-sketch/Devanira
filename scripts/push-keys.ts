// Prints a new VAPID key pair for Web Push. Store the private key in the
// worker's secret store only. Rotating keys invalidates every subscription.
import webpush from "web-push";
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:<operator contact>");
