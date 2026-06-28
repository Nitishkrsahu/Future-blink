import { connectDB } from "../mongodb.server";

export const loader = async () => {
  await connectDB();

  return Response.json({
    message: "MongoDB Connected Successfully",
  });
};

export default function TestDB() {
  return <h1>MongoDB Test</h1>;
}