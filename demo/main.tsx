import { LoginForm } from "@/components/LoginForm";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import { library } from "./catalog";
import "@/styles.css";
const samplePassword = "bibliotheca-demo";

export default function Demo() {
  const [signedIn, setSignedIn] = useState(false);
  if (!signedIn)
    return (
      <LoginForm
        logo={library.logo}
        label="Demo password"
        initialPassword={samplePassword}
        description={
          <>
            Read-only demo · The password is filled in for you.
            <br />
            Select <strong>Sign in</strong> to explore the sample library.
          </>
        }
        signIn={(password) => {
          if (password !== samplePassword)
            throw new Error("Use the demo password “" + samplePassword + "”.");
          history.replaceState(null, "", location.href.split("#")[0]);
          setSignedIn(true);
        }}
      />
    );
  return <App offline={{ ...library, signOut: () => setSignedIn(false) }} />;
}
createRoot(document.getElementById("root")!).render(<Demo />);
