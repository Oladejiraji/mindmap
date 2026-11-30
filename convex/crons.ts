import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("remove deleted nodes and connections", { hours: 24 }, internal.purge.deleted, {});
crons.interval("remove stored files no node uses", { hours: 24 }, internal.purge.orphanFiles, {});

export default crons;
