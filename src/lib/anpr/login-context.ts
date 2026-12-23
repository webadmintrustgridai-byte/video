import { createContext, useContext } from "react";

/** Goes back to the first screen, where people choose Visitor or Admin login. */
export const LeaveContext = createContext<(() => void) | null>(null);

/** Null on screens that open without the two logins. */
export const useLeave = () => useContext(LeaveContext);
