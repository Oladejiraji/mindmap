import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("remove deleted nodes and connections", { hours: 24 }, internal.purge.deleted, {});

export default crons;
