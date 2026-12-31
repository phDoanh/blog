import { register } from "./client"

// Membership works without a secure context, worker support or connectivity.
void register().catch(() => {})
