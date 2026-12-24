import { createContext, useContext } from "react";

/** Goes back to the Admin login. */
export const LeaveContext = createContext<(() => void) | null>(null);

/** Null on screens that open without a login. */
export const useLeave = () => useContext(LeaveContext);
