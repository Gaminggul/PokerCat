import { type AppType } from "next/app";
import { type Session } from "next-auth";
import { SessionProvider } from "next-auth/react";
import { api } from "../utils/api";
import "../styles/globals.css";
import { NextUIProvider } from "@nextui-org/react";
import Head from "next/head";

const MyApp: AppType<{ session: Session | null }> = ({
    Component,
    pageProps: { session, ...pageProps },
}) => {
    return (
        <>
            <Head>
                <script
                    dangerouslySetInnerHTML={{
                        __html: `(function(){try{if(localStorage.getItem('darkMode')==='true'){document.documentElement.classList.add('dark')}}catch(e){}})()`,
                    }}
                />
            </Head>
            <SessionProvider session={session}>
                <NextUIProvider>
                    <Component {...pageProps} />
                </NextUIProvider>
            </SessionProvider>
        </>
    );
};

export default api.withTRPC(MyApp);
